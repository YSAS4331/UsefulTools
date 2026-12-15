class ToolTextarea extends HTMLElement {
  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;
    this.setAttribute("data-tool-control", "");
  }
}

if (!customElements.get("tool-textarea")) customElements.define("tool-textarea", ToolTextarea);
