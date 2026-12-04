import { adoptStyleSheet } from '../styles/adopt-style-sheet';

const css = `
.bl-suggestion-deck {
  flex: 0 0 auto; min-width: 0; width: 100%;
}
.bl-suggestion-column {
  box-sizing: border-box; width: min(100%, 620px); margin-inline: auto;
  padding: clamp(16px,39cqh,calc(100cqh - 155px)) 16px 24px;
  --deck-opening: clamp(64px,14cqh,116px);
  --deck-cover: 62px;
}
.bl-suggestion-heading {display:grid; gap:4px; text-align:center; margin:0 0 16px;}
.bl-suggestion-heading > * {margin:0; font-size:22px; line-height:26px; font-weight:400;}
.bl-suggestion-heading > p, .bl-suggestion-body, .bl-suggestion-preview {color:var(--deck-muted);}
.bl-suggestion-stage {position:relative;}
.bl-suggestion-list {display:grid; gap:6px; position:relative; isolation:isolate;}
.bl-suggestion-item {min-width:0;}
.bl-suggestion-detail {display:grid; align-content:start; justify-items:start; gap:6px; padding:16px;}
.bl-suggestion-detail h2 {font:inherit; font-size:18px; line-height:1.26; font-weight:600; margin:4px 0 0;}
.bl-suggestion-body {margin:0; font-size:16px; line-height:1.4;}
.bl-suggestion-symbol {line-height:1.15; font-size:18px;}
.bl-suggestion-summary {display:none;}
.bl-suggestion-stop {height:0;}
.bl-suggestion-action {margin-top:6px;}
@supports (animation-timeline: scroll()) and (animation-range: 0px 100px) {
  /* Screen owns scrolling and the custom web indicator. The deck contributes only content. */
  [data-bloom-screen-viewport="element"]:has(.bl-suggestion-deck[data-scroll-owner="element"]):not(:has([data-bloom-screen-viewport] .bl-suggestion-deck)),
  :root:has(.bl-suggestion-deck[data-scroll-owner="document"]) {
    scroll-timeline: --bloom-deck block;
    scroll-snap-type: y proximity;
  }
  .bl-suggestion-deck[data-has-items] .bl-suggestion-stage {
    padding-block-start:var(--deck-opening);
    min-height:calc(100cqh - var(--deck-header,0px) - 20px);
  }
  .bl-suggestion-start {height:1px; margin-bottom:-1px; scroll-snap-align:start;}
  .bl-suggestion-stop {
    height:1px; margin-bottom:-1px; scroll-snap-align:start; scroll-snap-stop:always;
    scroll-margin-block-start:calc(var(--deck-header, 0px) + 16px);
  }
  .bl-suggestion-list, .bl-suggestion-item, .bl-suggestion-summary, .bl-suggestion-detail {
    animation-duration:auto; animation-timing-function:linear; animation-fill-mode:both;
    animation-timeline:--bloom-deck; animation-range:0px var(--deck-opening);
  }
  .bl-suggestion-list {animation-name:bl-deck-unfold;}
  .bl-suggestion-item {animation-name:bl-deck-emerge;}
  .bl-suggestion-item:first-of-type {animation-name:bl-deck-open-card;}
  .bl-suggestion-item:first-of-type .bl-suggestion-detail {animation-name:bl-deck-read;}
  .bl-suggestion-summary {
    display:flex; align-items:center; gap:12px; position:absolute; z-index:1;
    inset:0 0 auto; height:var(--deck-cover); box-sizing:border-box; padding:0 14px;
    border-radius:20px; border:1px solid var(--deck-border); background:var(--deck-fill);
    color:inherit; font:inherit; text-align:start; cursor:pointer; animation-name:bl-deck-close-cover;
  }
  .bl-suggestion-summary::before,.bl-suggestion-summary::after {
    content:""; position:absolute; pointer-events:none; z-index:-1; top:100%; height:5px;
    border:1px solid var(--deck-border); border-top:0; border-radius:0 0 16px 16px;
    background:var(--deck-fill); inset-inline:8px;
  }
  .bl-suggestion-summary::after {top:calc(100% + 5px); inset-inline:15px;}
  .bl-suggestion-summary:focus-visible {outline:2px solid currentColor;outline-offset:3px;}
  .bl-suggestion-lines {min-width:0; display:grid; gap:3px;}
  .bl-suggestion-lines > span {overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
  .bl-suggestion-summary-title {font-weight:600;}
  /* Offset the browser’s initial upward motion as the cards fan down. Once unfolded,
     all pages follow the native scroller in normal flow at their intrinsic heights. */
  @keyframes bl-deck-unfold {
    from {transform:translateY(calc(0px - var(--deck-opening)));}
    54% {transform:translateY(14px);}
    to {transform:translateY(0);}
  }
  @keyframes bl-deck-open-card {
    from {clip-path:inset(0 0 max(0px,calc(100% - var(--deck-cover))) round 20px);}
    to {clip-path:inset(0 round 20px);}
  }
  @keyframes bl-deck-emerge {
    from {opacity:0; visibility:hidden; transform:translateY(-85%) scaleX(.96);}
    10% {visibility:visible; opacity:0;}
    to {visibility:visible; opacity:1; transform:none;}
  }
  @keyframes bl-deck-read {
    0%,20% {opacity:0; visibility:hidden;}
    21% {visibility:visible;}
    85%,100% {opacity:1; visibility:visible;}
  }
  @keyframes bl-deck-close-cover {
    0%,12% {opacity:1; visibility:visible;}
    52%,100% {opacity:0; visibility:hidden;}
  }
  @media (prefers-reduced-motion: reduce) {
    .bl-suggestion-list,.bl-suggestion-item,.bl-suggestion-summary,.bl-suggestion-detail {
      animation-timing-function:steps(1,end);
    }

  }
}
`;

export function installStackCSS() {
  adoptStyleSheet('bloom-suggestion-stack', css);
}
