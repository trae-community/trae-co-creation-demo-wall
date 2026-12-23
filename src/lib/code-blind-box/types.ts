export type BlindBoxDraw = {
  slot: 1 | 2;
  /** 按版本词池顺序排列的词数组：1024 为 [主题, 功能, 风格]，年终为 [关键词] */
  words: string[];
  drawnAt: string;
};

export type BlindBoxSession = {
  options: BlindBoxDraw[];
  chosenSlot: 1 | 2 | null;
  confirmed: boolean;
};
