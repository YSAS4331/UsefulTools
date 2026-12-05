import "/components/collapse.js";
import "/components/switch.js";
import "/components/modal.js";
import "/components/search.js";
import "/components/settings.js";
import { Modals } from "/managers/modals.js";
import "/components/sidebar.js";
import "/components/header.js";
import { LibDB, LibDBError } from "https://cdn.jsdelivr.net/gh/YSAS4331/LibDB@main/libdb.min.js";

const modals = new Modals();

/* ---- Editor2 共通リフレッシュ ---- */
const refreshEditors = (mode) => {
  document.querySelectorAll("com-editor").forEach((editor) => {
    if (typeof editor.refresh !== "function") return;
    try {
      const result = editor.refresh({ mode });
      if (!result?.success) {
        console.warn(`[Editor2] ${mode} refresh に失敗しました。`, result?.errors || result);
      }
    } catch (error) {
      console.warn(`[Editor2] ${mode} refresh を実行できませんでした。`, error);
    }
  });
};

let resizeRefreshFrame = 0;
const scheduleLayoutRefresh = () => {
  if (resizeRefreshFrame) cancelAnimationFrame(resizeRefreshFrame);
  resizeRefreshFrame = requestAnimationFrame(() => {
    resizeRefreshFrame = 0;
    refreshEditors("layout");
  });
};

window.addEventListener("resize", scheduleLayoutRefresh, { passive: true });
document.addEventListener("fullscreenchange", scheduleLayoutRefresh);
window.addEventListener("app:appearance-change", () => {
  refreshEditors("render");
});


const icons = Object.create(null);
const iconPromises = new Map();
const failedIcons = new Set();
const lucideModuleUrl = "https://cdn.jsdelivr.net/npm/lucide@1.25.0/+esm";
let lucideModulePromise;

const toIconKey = (name) => name
  .split("-")
  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  .join("");

const loadLucideModule = () => {
  if (!lucideModulePromise) {
    lucideModulePromise = import(lucideModuleUrl).catch((error) => {
      lucideModulePromise = null;
      throw error;
    });
  }
  return lucideModulePromise;
};

const loadIcon = (name) => {
  const key = toIconKey(name);
  if (icons[key]) return Promise.resolve(icons[key]);
  if (failedIcons.has(name)) {
    return Promise.reject(new Error(`Lucide icon "${name}" could not be loaded.`));
  }

  if (!iconPromises.has(name)) {
    const promise = loadLucideModule()
      .then((module) => {
        const icon = module[key];
        if (!Array.isArray(icon)) {
          throw new TypeError(`Lucide icon export not found: ${name}`);
        }
        icons[key] = icon;
        return icon;
      })
      .catch((error) => {
        failedIcons.add(name);
        throw error;
      });
    iconPromises.set(name, promise);
  }

  return iconPromises.get(name);
};

const createIcons = async ({
  icons: providedIcons,
  root = document.body,
  ...options
} = {}) => {
  if (providedIcons && providedIcons !== icons) {
    Object.assign(icons, providedIcons);
  }

  const elements = [
    ...(root?.matches?.("[data-lucide], [icon-name]") ? [root] : []),
    ...(root?.querySelectorAll?.("[data-lucide], [icon-name]") || [])
  ];
  const names = [...new Set(elements
    .map((element) => element.getAttribute("data-lucide") || element.getAttribute("icon-name"))
    .filter((name) => name && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
    .filter((name) => !icons[toIconKey(name)]))];

  await Promise.all(names.map(async (name) => {
    try {
      await loadIcon(name);
    } catch (error) {
      console.warn(`[icons] "${name}" の読み込みに失敗しました。folder にフォールバックします。`, error);
      try {
        icons[toIconKey(name)] = await loadIcon("folder");
      } catch (fallbackError) {
        console.error("[icons] フォールバックアイコンの読み込みにも失敗しました。", fallbackError);
      }
    }
  }));

  if (!Object.keys(icons).length) return;

  const module = await loadLucideModule();
  module.createIcons({ ...options, icons, root });
};

const setupIcons = (root = document.body) => createIcons({ root });

const setupCommonStorage = () => {
  const cs = window.spaRouter?.commonStorage;
  if (!cs) return false;

  const getDatabase = () => {
    let promise = cs.get("databasePromise");
    if (!promise) {
      const db = new LibDB("UsefulTools", "auto", {
        favorite: { keyPath: "id" },
        history: { keyPath: "id" },
        settings: { keyPath: "key" }
      });
      promise = db.ready.then(() => db).catch((error) => {
        cs.delete("databasePromise");
        cs.delete("favoriteDBPromise");
        db.close();
        throw error;
      });
      cs.set("databasePromise", promise);
      cs.set("favoriteDBPromise", promise);
    }
    return promise;
  };

  cs.set("createIcons", createIcons);
  cs.set("lucideIcons", icons);
  cs.set("getDatabase", getDatabase);
  cs.set("LibDB", LibDB);
  cs.set("LibDBError", LibDBError);
  cs.set("Modals", modals);

  const toolsPromise = fetch("/assets/tools.json")
    .then((response) => {
      if (!response.ok) {
        throw new Error(`tools.jsonの読み込みに失敗しました: HTTP ${response.status}`);
      }
      return response.json();
    })
    .then((tools) => {
      cs.set("tools", tools);
      return tools;
    });

  cs.set("toolsPromise", toolsPromise);

  let currentTheme = "system";
  let currentAccentColor = "green";
  let systemThemeQuery;
  const applyAccentColor = (value) => {
    const colors = ["green", "blue", "red", "purple", "orange", "pink"];
    const root = document.documentElement;
    colors.forEach((color) => root.classList.toggle(color, color === value));
  };
  const applyTheme = (value) => {
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", value === "dark" || (value === "system" && prefersDark));
  };
  const applyAppearance = () => {
    applyTheme(currentTheme);
    applyAccentColor(currentAccentColor);
    window.dispatchEvent(new Event("app:appearance-change"));
  };
  const onSystemThemeChange = () => {
    if (currentTheme === "system") applyAppearance();
  };
  systemThemeQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
  systemThemeQuery?.addEventListener?.("change", onSystemThemeChange);

  const themePromise = getDatabase().then(async (db) => {
    const settings = db.store("settings");
    const saved = await settings.get("theme");
    const accent = await settings.get("accentColor");
    currentTheme = saved?.value || "system";
    currentAccentColor = accent?.value || "green";
    applyAppearance();
    db.on("change", async (event) => {
      if (!event.stores?.includes("settings")) return;
      const record = await settings.get("theme");
      const accent = await settings.get("accentColor");
      currentTheme = record?.value || "system";
      currentAccentColor = accent?.value || "green";
      applyAppearance();
    });
  });

  const loadingTimeout = setTimeout(() => {
    const overlay = document.getElementById("app-loading");
    if (!overlay) return;
    overlay.classList.add("is-hidden");
    setTimeout(() => overlay.remove(), 500);
    console.error("[loading] 初期化がタイムアウトしました。");
  }, 15000);

  Promise.allSettled([getDatabase(), toolsPromise, themePromise]).then(() => {
    clearTimeout(loadingTimeout);
    const overlay = document.getElementById("app-loading");
    if (overlay) {
      overlay.classList.add("is-hidden");
      overlay.addEventListener("transitionend", () => overlay.remove(), { once: true });
      setTimeout(() => overlay.remove(), 500);
    }
    window.dispatchEvent(new Event("app:ready"));
  });

  toolsPromise.catch((error) => {
    console.error("[tools] ツール一覧の読み込みに失敗しました。", error);
  });

  return true;
};

if (!setupCommonStorage()) {
  window.addEventListener("spa:router", (e) => {
    if (e.detail?.type === "setup-ok") {
      setupCommonStorage();
    }
    if (e.detail?.type === "after") setupIcons();
  });
} else {
  window.addEventListener("spa:router", (e) => {
    if (e.detail?.type === "after") setupIcons();
  });
}

setupIcons();
