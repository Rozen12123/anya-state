const $ = id => document.getElementById(id);
const activities = { sleep: "睡觉", eat: "吃饭", study: "学习", sport: "运动", out: "出去玩", lab: "做实验", rest: "休息", busy: "在忙" };

const OWNER = "Rozen12123";
const REPO = "anya-state";
const FILE = "status.json";
const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${FILE}`;

let token = "";
try { token = localStorage.getItem("anya.owner") || ""; } catch { /* Browser storage may be disabled. */ }
let state = { status: { activity: "", note: "", changed: 0 } };

async function github(path, options = {}) {
    const response = await fetch(API, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github+json",
            "Content-Type": "application/json",
            ...options.headers,
        },
        cache: "no-store",
    });
    if (!response.ok) {
        const body = await response.text().catch(() => "");
        let message = "连接失败，请重试";
        try { message = JSON.parse(body).message || message; } catch { /* Keep default text. */ }
        throw new Error(message);
    }
    return response;
}

async function readFile() {
    const response = await fetch(`${API}?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
        cache: "no-store",
    });
    if (!response.ok) {
        if (response.status === 401 || response.status === 403) throw new Error("访问令牌无效或没有权限");
        if (response.status === 404) throw new Error("找不到状态文件");
        throw new Error("连接失败，请重试");
    }
    const data = await response.json();
    const text = new TextDecoder().decode(Uint8Array.from(atob(data.content.replace(/\s/g, "")), c => c.charCodeAt(0)));
    return { sha: data.sha, value: JSON.parse(text) };
}

async function writeStatus(next) {
    const { sha } = await readFile();
    const content = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(next, null, 2) + "\n")));
    await github(API, {
        method: "PUT",
        body: JSON.stringify({
            message: `status: ${next.activity}`,
            content,
            sha,
            branch: "main",
        }),
    });
}

for (const [activity, label] of Object.entries(activities)) {
    const choice = document.createElement("label");
    choice.className = "choice";
    const input = document.createElement("input");
    Object.assign(input, { type: "radio", name: "activity", value: activity, required: true });
    const text = document.createElement("span");
    text.textContent = label;
    choice.append(input, text);
    $("activities").append(choice);
}

function showStatus() {
    const { activity, note, changed } = state.status;
    const date = new Date(changed * 1000);
    $("current-status").textContent = activity
        ? `最近一次 · ${activities[activity]} · ${date.toLocaleString("zh-CN")}`
        : "还没有更新状态";
    for (const input of $("activities").querySelectorAll("input")) input.checked = input.value === activity;
    $("note").value = note || "";
}

async function login(key) {
    token = key.trim();
    try {
        const { value } = await readFile();
        state.status = value;
        // Keep the token so the next visit skips the login card. Storage may be
        // unavailable (private mode, blocked cookies), in which case the token
        // still works for this tab.
        try { localStorage.setItem("anya.owner", token); } catch { }
        $("login").hidden = true;
        $("welcome").textContent = "江江 · 玊玊 · 2026.09.05";
        $("welcome").hidden = false;
        $("status").hidden = false;
        $("status-title").textContent = "江江在干嘛";
        $("logout").hidden = false;
        $("key").value = "";
        showStatus();
    } catch (error) {
        // Only discard the token when GitHub says it is actually invalid, so a
        // transient network or rate-limit error does not force a re-login.
        const invalid = /令牌无效|没有权限|Bad credentials/i.test(error.message);
        if (invalid) {
            token = "";
            try { localStorage.removeItem("anya.owner"); } catch { }
            $("login").hidden = false;
            $("status").hidden = true;
        }
        $("login-message").textContent = error.message;
    }
}

function onSubmit(formId, messageId, handle) {
    $(formId).onsubmit = async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector("button[type=submit]");
        const message = $(messageId);
        message.textContent = "";
        button.disabled = true;
        try { await handle(form, message); }
        catch (error) { message.textContent = error.message || "暂时无法连接，请重试"; }
        finally { button.disabled = false; }
    };
}

onSubmit("login-form", "login-message", () => login($("key").value));
onSubmit("status-form", "status-message", async (form, message) => {
    const next = {
        activity: new FormData(form).get("activity"),
        note: $("note").value.trim(),
        changed: Math.floor(Date.now() / 1000),
    };
    await writeStatus(next);
    state.status = next;
    showStatus();
    message.textContent = "已更新，她点开小屏就能看到。";
});

$("logout").onclick = async () => {
    try { localStorage.removeItem("anya.owner"); } catch { }
    location.replace(location.pathname);
};

// A saved link such as .../anya-state/#key=<token> logs in automatically, which
// survives browsers that clear site storage between visits. The token is removed
// from the address bar right away so it is not left visible or in history.
const fromLink = new URLSearchParams(location.hash.slice(1)).get("key");
if (fromLink) {
    history.replaceState(null, "", location.pathname);
    login(fromLink);
} else if (token) {
    login(token);
}
