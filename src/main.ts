import "./style.css";
import { initScene } from "./scene";
import { updateOrbital } from "./orbital-renderer";
import { initControls } from "./controls";
import { getOrbitalName } from "./orbital-names";

const canvas = document.getElementById("viewport") as HTMLCanvasElement;
const controlsEl = document.getElementById("controls")!;
const orbitalNameEl = document.getElementById("orbital-name")!;
const loadingEl = document.getElementById("loading")!;

const { scene, camera } = initScene(canvas);

initControls(controlsEl, ({ n, l, m }) => {
  orbitalNameEl.textContent = getOrbitalName(n, l, m);
  loadingEl.classList.remove("hidden");
  setTimeout(() => {
    updateOrbital(scene, camera, n, l, m);
    loadingEl.classList.add("hidden");
  }, 0);
});
