// SHA-256 of every Help system prompt the three apps send, so the proxy can
// tell a real Help request from one that only claims to be. Help is free and
// unlimited, so the instructions in it must be exactly the app's own: a caller
// who writes their own system prompt gets no free pass.
//
// Regenerate after a Help prompt or a guide behind it changes. From the Flow repo:
//   node scripts/help-prompt-hashes.mjs --loop ../sd-studio --lens ../lens
// (run `npm ci` in each repo first), then ADD the new hash and keep the old
// one while app builds that still send it are live. A stale hash is safe: Help
// then counts as an ordinary request until it is added.
export const HELP_PROMPT_HASHES: Record<string, string> = {
  "87d8b14fe67537c547b67961615236a88499fc1fdf6726524746ece73e3f7040": "flow",
  // After the question page section was added to the Flow guide (Access → The question).
  // The line above stays while builds that still send it are live.
  "f3710f878ac44efcbb39dc5f84ae2956f089d6954e891c95860f16cdaf61241d": "flow",
  // After the Draw inspector section of the guide described the simple settings it now edits.
  // The lines above stay while builds that still send them are live.
  "6b5ca51a0346031decb6790a76726120ca20dda5ee6e7693a54c8c24a36ee4f9": "flow",
  // After the removed SimPy "Run in Browser" option was taken out of the guide and help reference.
  // The lines above stay while builds that still send them are live.
  "9d8720da81d95ffe759f0bb1e54966775e1436bc53e799a49d00fe74c408de66": "flow",
  "804d85381aedd720a1a66d5b8467f5611a2ec20e0fff9d3168b8879283963042": "loop",
  "d13cbd66d82f1ecf5a4a693f8fb2d4e9ca9d5aa823b7835a70022bb287099aeb": "lens",
  // After the "Using your own AI key" paragraph was added to each guide (Loop PR 601, Lens PR 298).
  // The two above stay while builds that still send them are live.
  "16610bc0a7ac09ecce56a5d67da34d8c51dd851a877bff8012f539aff0347652": "loop",
  "3dac72054c2e2734d0cea0bf95ae0cb09542e4c8f6f54e1cce6f9b0bedd990bb": "lens",
  // After the Causal map section was added to the Lens guide (Lens PR 301).
  // The Lens line above stays while builds that still send it are live.
  "8e194dc83c32174ce688a7d99aa11e87b34a1adc3e2751c0ab4a1a473746bef8": "lens",
};
