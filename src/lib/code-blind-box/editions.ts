import { blindBoxAssets } from './assets';
import {
  CODE_BLIND_BOX_FUNCTION_WORDS,
  CODE_BLIND_BOX_STYLE_WORDS,
  CODE_BLIND_BOX_THEME_WORDS,
  NEW_YEAR_KEYWORDS,
} from './words';

/** 盲盒活动版本：换活动只加配置，库表/接口/组件不再分叉 */
export type BlindBoxEditionId = '1024' | 'year-end';

export type BlindBoxEditionConfig = {
  id: BlindBoxEditionId;
  /** 后台/管理展示名 */
  label: string;
  /** 每组词由哪些词池组成；词池数量 = 每组抽出的词数（1024 三池三词，年终一池一词） */
  wordPools: readonly (readonly string[])[];
  /** 抽第 2 组时排除第 1 组已抽到的词 */
  excludePreviousWords: boolean;
  /** 文案命名空间（translations 顶层 key） */
  copyNamespace: 'CodeBlindBox' | 'NewYearBlindBox';
  /** 弹窗顶部是否用「品牌号 + 名称」拆字样式（1024 专属字体处理） */
  brandHeader: boolean;
  /** 抽卡前 TRAE 宝举牌图 */
  mascotInvite: string;
  /** 命题句模板变量：按词数组组装翻译占位符 */
  promptArgs: (words: string[]) => Record<string, string>;
};

export const BLIND_BOX_EDITIONS: Record<BlindBoxEditionId, BlindBoxEditionConfig> = {
  '1024': {
    id: '1024',
    label: '1024 代码盲盒',
    wordPools: [
      CODE_BLIND_BOX_THEME_WORDS,
      CODE_BLIND_BOX_FUNCTION_WORDS,
      CODE_BLIND_BOX_STYLE_WORDS,
    ],
    excludePreviousWords: false,
    copyNamespace: 'CodeBlindBox',
    brandHeader: true,
    mascotInvite: blindBoxAssets.mascotInvite,
    promptArgs: (words) => ({
      themeWord: words[0] ?? '',
      functionWord: words[1] ?? '',
      styleWord: words[2] ?? '',
    }),
  },
  'year-end': {
    id: 'year-end',
    label: '年终代码盲盒',
    wordPools: [NEW_YEAR_KEYWORDS],
    excludePreviousWords: true,
    copyNamespace: 'NewYearBlindBox',
    brandHeader: false,
    mascotInvite: blindBoxAssets.mascotInviteGoodLuck,
    promptArgs: (words) => ({ keyword: words[0] ?? '' }),
  },
};

export const BLIND_BOX_EDITION_IDS = Object.keys(BLIND_BOX_EDITIONS) as BlindBoxEditionId[];

export function isBlindBoxEditionId(value: unknown): value is BlindBoxEditionId {
  return typeof value === 'string' && value in BLIND_BOX_EDITIONS;
}

export function resolveBlindBoxEditionId(raw?: string | null): BlindBoxEditionId {
  const normalized = raw?.trim();
  return isBlindBoxEditionId(normalized) ? normalized : '1024';
}

export function getBlindBoxEdition(id: string): BlindBoxEditionConfig {
  return BLIND_BOX_EDITIONS[resolveBlindBoxEditionId(id)];
}

/** 当前生效版本：NEXT_PUBLIC_BLIND_BOX_EDITION（未配置时回退 1024） */
export function getActiveBlindBoxEditionId(): BlindBoxEditionId {
  return resolveBlindBoxEditionId(
    process.env.NEXT_PUBLIC_BLIND_BOX_EDITION ?? process.env.BLIND_BOX_EDITION
  );
}

export function getActiveBlindBoxEdition(): BlindBoxEditionConfig {
  return BLIND_BOX_EDITIONS[getActiveBlindBoxEditionId()];
}
