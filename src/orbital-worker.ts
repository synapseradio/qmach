/**
 * Web Worker for orbital point generation.
 * Uses importance sampling on the radial coordinate and rejection on the angular part.
 * Streams batches back to the main thread.
 */

import {
  precomputeConstants,
  tabulateRadialCDF,
  sampleRadiusCDF,
  estimateMaxAngularSq,
} from "./wavefunction";

const BATCH_SIZE = 4_000;

function targetPointCount(n: number): number {
  const base = 8_000;
  return Math.min(Math.round(base * Math.pow(n / 2, 2.5)), 100_000);
}

export type WorkerRequest = {
  n: number;
  l: number;
  m: number;
  count?: number;
};

export type WorkerBatchMessage = {
  type: "batch";
  positions: Float32Array;
  densities: Float32Array;
  batchCount: number;
  totalAccepted: number;
  done: boolean;
};

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { n, l, m, count } = e.data;
  const effectiveCount = count ?? targetPointCount(n);
  const rMax = n * n * 3 + 5;

  const evaluator = precomputeConstants(n, l, m);
  const radialCdf = tabulateRadialCDF(evaluator, rMax);
  const maxAngSq = estimateMaxAngularSq(evaluator);

  let totalAccepted = 0;

  while (totalAccepted < effectiveCount) {
    const remaining = effectiveCount - totalAccepted;
    const batchTarget = Math.min(BATCH_SIZE, remaining);

    const batchPositions = new Float32Array(3 * batchTarget);
    const batchDensities = new Float32Array(batchTarget);
    let batchAccepted = 0;

    while (batchAccepted < batchTarget) {
      const r = sampleRadiusCDF(radialCdf);
      const theta = Math.acos(1 - 2 * Math.random());
      const phi = 2 * Math.PI * Math.random();

      const angSq = evaluator.angularSq(theta, phi);
      if (Math.random() < angSq / maxAngSq) {
        const sinTheta = Math.sin(theta);
        const base = batchAccepted * 3;
        batchPositions[base] = r * sinTheta * Math.cos(phi);
        batchPositions[base + 1] = r * sinTheta * Math.sin(phi);
        batchPositions[base + 2] = r * Math.cos(theta);
        batchDensities[batchAccepted] = evaluator.density(r, theta, phi);
        batchAccepted++;
      }
    }

    totalAccepted += batchAccepted;
    const done = totalAccepted >= effectiveCount;

    const message: WorkerBatchMessage = {
      type: "batch",
      positions: batchPositions,
      densities: batchDensities,
      batchCount: batchAccepted,
      totalAccepted,
      done,
    };

    const transfer = [batchPositions.buffer, batchDensities.buffer];
    (postMessage as (msg: unknown, transfer: ArrayBuffer[]) => void)(
      message,
      transfer,
    );
  }
};
