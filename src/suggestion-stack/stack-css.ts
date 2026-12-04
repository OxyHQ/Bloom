import { adoptStyleSheet } from '../styles/adopt-style-sheet';

const css = `
.bl-suggestion-deck { flex:0 0 auto; width:100%; min-width:0; }
.bl-suggestion-column {
  box-sizing:border-box; width:min(100%,620px); margin-inline:auto;
  padding:clamp(16px,39cqh,calc(100cqh - 155px)) 16px 24px;
  --deck-opening:clamp(140px,24cqh,200px); --deck-cover:72px; --deck-gap:16px;
}
.bl-suggestion-heading { margin:0 0 24px; text-align:center; display:grid; gap:4px; }
.bl-suggestion-heading > * { margin:0; font-size:22px; line-height:28px; font-weight:400; }
.bl-suggestion-heading > p,.bl-suggestion-preview { color:var(--deck-muted); }
.bl-suggestion-stage,.bl-suggestion-list { position:relative; }
.bl-suggestion-list { isolation:isolate; display:flow-root; }
.bl-suggestion-item { position:relative; min-width:0; }
.bl-suggestion-item + .bl-suggestion-item { margin-top:var(--deck-gap); }
.bl-suggestion-shell { box-sizing:border-box; display:grid; grid-template-rows:1fr; min-height:var(--deck-cover); }
.bl-suggestion-crop { min-height:0; overflow:clip; }
.bl-suggestion-detail { padding:20px; }
.bl-suggestion-title { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.bl-suggestion-title h2 { margin:0; font-size:21px; line-height:1.22; font-weight:600; }
.bl-suggestion-title > span,.bl-suggestion-summary .bl-suggestion-symbol {
  white-space:nowrap; flex:none; font-size:9px;
}
.bl-suggestion-body { margin:14px 0; font-size:18px; line-height:1.51; }
.bl-suggestion-action { display:grid; }
.bl-suggestion-summary { display:none; }
.bl-suggestion-marker { position:absolute; inset:0 auto auto 0; width:1px; height:1px; pointer-events:none; }
.bl-suggestion-stop { height:0; scroll-margin-block-start:calc(var(--deck-header,0px) + 28px); }
@supports (animation-timeline:scroll()) and (animation-range:0px 100px) {
  [data-bloom-screen-viewport="element"]:has(.bl-suggestion-deck[data-scroll-owner="element"]):not(:has([data-bloom-screen-viewport] .bl-suggestion-deck)),
  :root:has(.bl-suggestion-deck[data-scroll-owner="document"]) { scroll-timeline:--bloom-deck block; }
  /* The Screen always has enough travel to open the deck, even with a single card. */
  .bl-suggestion-deck[data-has-items] .bl-suggestion-stage { min-height:calc(100cqh + var(--deck-opening)); }
  .bl-suggestion-item, .bl-suggestion-shell, .bl-suggestion-detail, .bl-suggestion-summary {
    animation-duration:auto; animation-fill-mode:both; animation-timing-function:linear;
    animation-timeline:--bloom-deck; animation-range:0px var(--deck-opening);
  }
  /* Each card grows from its own cover into its intrinsic grid track. The next card
     rides the preceding edge, so its travel also works for large text and translations. */
  /* WebKit can attach a named timeline after the first paint. Its underlying style
     is the closed cover so it is already usable before the first scroll event. */
  .bl-suggestion-item:not(:first-child) { animation-name:bl-deck-fan;
    margin-top:calc(5px - var(--deck-cover)); transform:scaleX(calc(1 - var(--deck-depth)*.028)); }
  .bl-suggestion-item:nth-child(n+4) { animation-name:bl-deck-tail; visibility:hidden;
    margin-top:calc(0px - var(--deck-cover)); }
  .bl-suggestion-shell { animation-name:bl-deck-shell; padding-block-start:var(--deck-cover);
    grid-template-rows:0fr; }
  .bl-suggestion-crop { display:flow-root; overflow:visible; }
  .bl-suggestion-detail { margin-block-start:calc(0px - var(--deck-cover)); }
  .bl-suggestion-detail { animation-name:bl-deck-detail; visibility:hidden; opacity:0; }
  .bl-suggestion-summary {
    display:flex; align-items:center; gap:14px; position:absolute; inset:0 0 auto;
    box-sizing:border-box; width:100%; height:var(--deck-cover); padding:0 16px; border:0;
    border-radius:inherit; background:transparent; color:inherit; font:inherit; text-align:start;
    animation-name:bl-deck-summary;
  }
  button.bl-suggestion-summary { cursor:pointer; }
  .bl-suggestion-summary:focus-visible { outline:2px solid currentColor; outline-offset:-3px; }
  .bl-suggestion-lines { display:grid; gap:3px; min-width:0; font-size:17px; line-height:1.23; }
  .bl-suggestion-lines > * { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .bl-suggestion-lines strong { font-weight:600; }
  @keyframes bl-deck-shell { from {grid-template-rows:0fr;} to {grid-template-rows:1fr;} }
  @keyframes bl-deck-fan {
    from { margin-top:calc(5px - var(--deck-cover)); transform:scaleX(calc(1 - var(--deck-depth)*.028)); }
    to { margin-top:var(--deck-gap); transform:none; }
  }
  @keyframes bl-deck-tail {
    from { visibility:hidden; margin-top:calc(0px - var(--deck-cover)); transform:scaleX(.944); }
    15% {visibility:visible;}
    to {visibility:visible; margin-top:var(--deck-gap); transform:none;}
  }
  @keyframes bl-deck-summary { 0%,18% {visibility:visible; opacity:1;}
    48%,100% { visibility:hidden; opacity:0;} }
  @keyframes bl-deck-detail { 0%,26% {visibility:hidden; opacity:0;}
    70%,100% {visibility:visible; opacity:1;} }
  @supports (grid-template-rows:subgrid) {
    /* Each item spans from the start through its own intrinsic row. Its Surface occupies
       the last row, so the two percentage translations cancel the card's own height
       and leave exactly the combined distance of every preceding card and gap. */
    .bl-suggestion-list { display:grid; grid-template-columns:minmax(0,1fr); row-gap:var(--deck-gap); }
    .bl-suggestion-list > .bl-suggestion-item {
      grid-column:1; grid-row:1 / var(--deck-row-end);
      display:grid; grid-template-rows:subgrid; margin:0; pointer-events:none;
      animation-name:bl-deck-track; transform:translateY(calc(-100% + var(--deck-depth) * 5px));
    }
    .bl-suggestion-list > .bl-suggestion-item:nth-child(n+4) {
      animation-name:bl-deck-track,bl-deck-tail-visibility;
    }
    .bl-suggestion-item > [data-bloom-surface] {
      grid-row:-2 / -1; pointer-events:auto;
      transform:translateY(100%) scaleX(calc(1 - var(--deck-depth)*.028));
      clip-path:inset(0 0 calc(100% - var(--deck-cover)) 0 round 24px);
      animation:bl-deck-surface linear both;
      animation-timeline:--bloom-deck; animation-range:0px var(--deck-opening);
    }
    .bl-suggestion-shell { display:block; animation:none; padding:0; }
    .bl-suggestion-detail { margin:0; }
    @keyframes bl-deck-track {
      from { transform:translateY(calc(-100% + var(--deck-depth) * 5px)); }
      to { transform:translateY(0); }
    }
    @keyframes bl-deck-surface {
      from { transform:translateY(100%) scaleX(calc(1 - var(--deck-depth)*.028));
        clip-path:inset(0 0 calc(100% - var(--deck-cover)) 0 round 24px); }
      to { transform:translateY(0) scaleX(1); clip-path:inset(0 0 0 0 round 24px); }
    }
    @keyframes bl-deck-tail-visibility { 0% {visibility:hidden;} 15%,100% {visibility:visible;} }
  }
  @media (prefers-reduced-motion:reduce) {
    .bl-suggestion-item,.bl-suggestion-shell,.bl-suggestion-summary,.bl-suggestion-detail,
    .bl-suggestion-item > [data-bloom-surface] {
      animation-timing-function:steps(1,end);
      animation-range:calc(var(--deck-opening) / 2) calc(var(--deck-opening) / 2 + 1px);
    }
  }
}
`;
export function installStackCSS() {
  adoptStyleSheet('bloom-suggestion-stack', css);
}
