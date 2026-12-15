class ToolSelect extends HTMLElement {
  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;
    this.setAttribute("data-tool-control", "");
  }
}

if (!customElements.get("tool-select")) customElements.define("tool-select", ToolSelect);
