// Per-tab counters: no background requests, shared service or persistent storage.
const tags = { boinks: document.getElementById("boinks"), jiggles: document.getElementById("jiggles") };
const counts = { boinks: 0, jiggles: 0 };
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function show(name) {
  const tag = tags[name];
  tag.firstElementChild.textContent = counts[name].toLocaleString("en-US");
}
function increment(name) {
  counts[name]++;
  show(name);
  if (!reduced.matches) tags[name].animate([{ transform: "translateX(-8px)" }, { transform: "none" }],
    { duration: 220, easing: "ease-out" });
}
export function addBoink(_hard, _touch) { increment("boinks"); }
export function addJiggle() { increment("jiggles"); }

document.documentElement.dataset.counts = "local";
for (const name of Object.keys(tags)) {
  show(name);
  tags[name].hidden = false;
  if (!reduced.matches) tags[name].animate([{ transform: "translateX(100%)" }, { transform: "none" }],
    { duration: 450, easing: "ease-out" });
}
