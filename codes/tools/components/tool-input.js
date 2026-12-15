class ToolInput extends HTMLElement {
  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;
    this.setAttribute("data-tool-control", "");
  }
}

if (!customElements.get("tool-input")) customElements.define("tool-input", ToolInput);
