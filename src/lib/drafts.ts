import type { Score } from '../../shared/score';

/**
 * 코드 랩의 저장 전 작업본. 탭을 오가도 저장 응답을 기다리지 않고 이어 쓰게 한다.
 * 되돌리기·복원이 일어나면 discardDrafts() 로 비우고 세대를 올린다. 그 전에 걸려 있던 자동 저장은
 * 세대가 달라진 것을 보고 포기한다 — 그러지 않으면 방금 되돌린 진행을 늦게 도착한 저장이 다시 덮어쓴다.
 */
export const scoreDrafts = new Map<string, Score>();
let generation = 0;

export function draftGeneration(): number {
  return generation;
}

export function discardDrafts(): void {
  scoreDrafts.clear();
  generation += 1;
}
