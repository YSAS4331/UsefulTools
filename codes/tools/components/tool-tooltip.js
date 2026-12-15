let tooltipSequence = 0;

class ToolTooltip extends HTMLElement {
  static get observedAttributes() { return ["text", "placement"]; }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._onKeydown = (event) => {
      if (event.key === "Escape") this.close();
    };
    this._onDocumentClick = (event) => {
      if (!this.contains(event.target)) this.close();
    };
    this._onClick = () => this.toggleAttribute("open");
  }

  connectedCallback() {
    if (!this.shadowRoot.hasChildNodes()) {
      this.shadowRoot.innerHTML = `
        <style>
          :host {
            position: relative;
            display: inline-flex;
            vertical-align: middle;
            min-width: 0;
          }
          .tooltip {
            position: absolute;
            z-index: 100;
            top: calc(100% + .55rem);
            left: 50%;
            width: max-content;
            max-width: min(17rem, calc(100vw - 2rem));
            padding: .6rem .75rem;
            border: 1px solid var(--border-color);
            border-radius: var(--radius-md);
            background: var(--surface);
            color: var(--text-primary);
            box-shadow: 0 5px 18px rgb(0 0 0 / 12%);
            font-family: inherit;
            font-size: .75rem;
            font-weight: 500;
            line-height: 1.5;
            text-align: left;
            white-space: normal;
            opacity: 0;
            visibility: hidden;
            pointer-events: none;
            transform: translate(-50%, -.2rem);
          }
          :host([placement="top"]) .tooltip {
            top: auto;
            bottom: calc(100% + .55rem);
            transform: translate(-50%, .2rem);
          }
          :host(:hover) .tooltip,
          :host(:focus-within) .tooltip,
          :host([open]) .tooltip {
            opacity: 1;
            visibility: visible;
            transform: translate(-50%, 0);
          }
          @media (hover: none) {
            :host(:not([open])) .tooltip {
              opacity: 0;
              visibility: hidden;
            }
          }
        </style>
        <slot></slot>
        <span class="tooltip" part="tooltip" role="tooltip"></span>
      `;
      this._slot = this.shadowRoot.querySelector("slot");
      this._slot.addEventListener("slotchange", () => this.syncDescription());
    }

    this.addEventListener("click", this._onClick);
    this.sync();
    this.syncDescription();
    document.addEventListener("keydown", this._onKeydown);
    document.addEventListener("click", this._onDocumentClick);
  }

  disconnectedCallback() {
    this.removeEventListener("click", this._onClick);
    document.removeEventListener("keydown", this._onKeydown);
    document.removeEventListener("click", this._onDocumentClick);
  }

  attributeChangedCallback() { this.sync(); }

  sync() {
    const tooltip = this.shadowRoot?.querySelector(".tooltip");
    if (tooltip) tooltip.textContent = this.getAttribute("text") || "";
  }

  syncDescription() {
    if (!this._slot) return;
    const tooltip = this.shadowRoot.querySelector(".tooltip");
    if (!tooltip.id) tooltip.id = `tool-tooltip-${++tooltipSequence}`;
    for (const element of this._slot.assignedElements({ flatten: true })) {
      const ids = new Set((element.getAttribute("aria-describedby") || "").split(/\\s+/).filter(Boolean));
      ids.add(tooltip.id);
      element.setAttribute("aria-describedby", [...ids].join(" "));
    }
  }

  close() { this.removeAttribute("open"); }
}

if (!customElements.get("tool-tooltip")) {
  customElements.define("tool-tooltip", ToolTooltip);
}
