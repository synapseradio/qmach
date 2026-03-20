import "./style.css";
import { initScene } from "./scene";
import { updateOrbital } from "./orbital-renderer";
import { initControls } from "./controls";

const canvas = document.getElementById("viewport") as HTMLCanvasElement;
const controlsEl = document.getElementById("controls")!;

const { scene } = initScene(canvas);

initControls(controlsEl, ({ n, l, m }) => {
  updateOrbital(scene, n, l, m);
});
