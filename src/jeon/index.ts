// 한옥마을 메인 프로젝트에서 가져다 쓰는 진입점
export { default as JeonGame } from './JeonGame';
export type { JeonGameProps } from './JeonGame';
export type { JeonOutcome, JeonStats, JeonStatsRepository } from './stats';
export { LocalStorageJeonRepository, TITLES as JEON_TITLES, titleFor as jeonTitleFor } from './stats';
export * as JEON_CONSTANTS from './constants';
