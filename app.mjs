const API_ROOT = "https://api.github.com";

class GitHubApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseInput(text) {
  const entries = [];

  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line) continue;

    const parts = line.split(",").map((part) => part.trim());
    if (parts.length === 1 && parts[0]) {
      entries.push({ query: parts[0], type: isEmail(parts[0]) ? "email" : "login" });
      continue;
    }

    if (parts.length === 2 && isEmail(parts[0]) && parts[1]) {
      entries.push({ query: parts[1], type: "login" });
      continue;
    }

    throw new Error(`第 ${index + 1} 行格式无效。请使用账号、邮箱，或“邮箱, 账号”。`);
  }

  if (entries.length === 0) {
    throw new Error("请输入至少一个 GitHub 账号或邮箱。");
  }
  return entries;
}

function isEmail(value) {
  return /^[^@\s,]+@[^@\s,]+$/.test(value);
}

async function fetchJson(url, token) {
  const headers = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { headers });
  if (!response.ok) {
    const detail = response.status === 403 || response.status === 429
      ? "GitHub API 速率限制或拒绝访问"
      : `GitHub API 返回 HTTP ${response.status}`;
    throw new GitHubApiError(response.status, detail);
  }
  return response.json();
}

export async function resolvePublicEmail(email, token) {
  const query = new URLSearchParams({ q: `${email} in:email`, per_page: "100" });
  const search = await fetchJson(`${API_ROOT}/search/users?${query}`, token);
  if (!Array.isArray(search.items)) {
    throw new Error("GitHub 邮箱搜索返回了无法识别的结果。");
  }

  let candidateFailure;
  for (const candidate of search.items) {
    try {
      const profile = await fetchJson(
        `${API_ROOT}/users/${encodeURIComponent(candidate.login)}`,
        token,
      );
      if (profile.email === email) return profile;
    } catch (error) {
      if (error.status === 404) continue;
      candidateFailure = error;
    }
  }

  if (candidateFailure) {
    throw new Error(`无法核验邮箱对应的公开资料：${candidateFailure.message}`);
  }
  return null;
}

function formatUtc(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("GitHub 返回了无效的 UTC 时间。");
  }
  return date.toISOString();
}

export async function lookupEntry(entry, token) {
  let profile;
  if (entry.type === "email") {
    profile = await resolvePublicEmail(entry.query, token);
    if (!profile) {
      return {
        query: entry.query,
        login: "未找到公开且完全匹配的邮箱",
        createdAt: "—",
        activity: { kind: "email_not_found", text: "无可核验的公开邮箱匹配" },
      };
    }
  } else {
    const login = entry.login || entry.query;
    profile = await fetchJson(`${API_ROOT}/users/${encodeURIComponent(login)}`, token);
  }

  const result = {
    query: entry.query,
    login: profile.login,
    createdAt: formatUtc(profile.created_at),
    activity: null,
  };

  try {
    const events = await fetchJson(
      `${API_ROOT}/users/${encodeURIComponent(profile.login)}/events/public`,
      token,
    );
    if (!Array.isArray(events)) {
      throw new Error("GitHub 返回了无法识别的公开活动结果。");
    }
    result.activity = events.length === 0
      ? { kind: "no_public_events", text: "未返回公开事件" }
      : { kind: "available", text: formatUtc(events[0].created_at) };
  } catch (error) {
    result.activity = {
      kind: "activity_failed",
      text: `公开活动查询失败：${error.message}`,
    };
  }

  return result;
}

function appendCell(row, text, className = "") {
  const cell = document.createElement("td");
  cell.textContent = text;
  if (className) cell.className = className;
  row.append(cell);
}

function renderResult(result) {
  const row = document.createElement("tr");
  appendCell(row, result.query);
  appendCell(row, result.login);
  appendCell(row, result.createdAt);
  appendCell(row, result.activity.text, result.activity.kind === "activity_failed"
    ? "status-failed"
    : result.activity.kind === "no_public_events" || result.activity.kind === "email_not_found"
      ? "status-empty"
      : "");
  document.querySelector("#results").append(row);
}

async function runLookup() {
  const button = document.querySelector("#lookup");
  const progress = document.querySelector("#progress");
  const error = document.querySelector("#error");
  const results = document.querySelector("#results");
  const token = document.querySelector("#token").value.trim();
  error.hidden = true;
  results.replaceChildren();

  let entries;
  try {
    entries = parseInput(document.querySelector("#identifiers").value);
  } catch (cause) {
    error.textContent = cause.message;
    error.hidden = false;
    return;
  }

  button.disabled = true;
  for (const [index, entry] of entries.entries()) {
    progress.textContent = `正在查询 ${index + 1}/${entries.length}`;
    try {
      renderResult(await lookupEntry(entry, token));
    } catch (cause) {
      renderResult({
        query: entry.query,
        login: entry.login || "—",
        createdAt: "—",
        activity: { kind: "activity_failed", text: `资料查询失败：${cause.message}` },
      });
    }
  }
  button.disabled = false;
  progress.textContent = `完成：${entries.length} 条`;
}

if (typeof document !== "undefined") {
  document.querySelector("#lookup").addEventListener("click", runLookup);
}
