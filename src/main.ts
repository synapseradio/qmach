import "./style.css";
import { initScene } from "./scene";
import { updateOrbital } from "./orbital-renderer";

const canvas = document.getElementById("viewport") as HTMLCanvasElement;

const { scene } = initScene(canvas);
updateOrbital(scene, 1, 0, 0);
