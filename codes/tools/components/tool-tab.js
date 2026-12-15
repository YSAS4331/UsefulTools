class ToolTab extends HTMLElement {
  constructor() {
    super();
    this.handleClick = this.handleClick.bind(this);
    this.handleKeydown = this.handleKeydown.bind(this);
  }

  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;
    this.setAttribute("role", this.getAttribute("role") || "tablist");
    this.addEventListener("click", this.handleClick);
    this.addEventListener("keydown", this.handleKeydown);
    this.sync();
  }

  disconnectedCallback() {
    this.removeEventListener("click", this.handleClick);
    this.removeEventListener("keydown", this.handleKeydown);
    this._initialized = false;
  }

  get tabs() {
    return [...this.querySelectorAll("[role='tab'], [data-tool-tab]")];
  }

  handleClick(event) {
    const tab = event.target.closest("[role='tab'], [data-tool-tab]");
    if (!tab || !this.contains(tab) || tab.disabled || tab.getAttribute("aria-disabled") === "true") return;
    this.activate(tab);
  }

  handleKeydown(event) {
    const tabs = this.tabs.filter((tab) => !tab.disabled && tab.getAttribute("aria-disabled") !== "true");
    const current = tabs.indexOf(event.target.closest("[role='tab'], [data-tool-tab]"));
    if (current < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;

    event.preventDefault();
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;

    this.activate(tabs[next], true);
  }

  activate(tab, moveFocus = false) {
    this.tabs.forEach((item) => {
      const selected = item === tab;
      item.setAttribute("role", "tab");
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;

      const panelId = item.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) {
        panel.hidden = !selected;
        panel.setAttribute("role", "tabpanel");
      }
    });

    if (moveFocus) tab.focus();
    this.dispatchEvent(new CustomEvent("change", {
      bubbles: true,
      composed: true,
      detail: { tab, value: tab.dataset.value ?? tab.id ?? null }
    }));
  }

  sync() {
    const tabs = this.tabs;
    if (!tabs.length) return;
    const selected = tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0];
    this.activate(selected);
  }
}

if (!customElements.get("tool-tab")) {
  customElements.define("tool-tab", ToolTab);
}
