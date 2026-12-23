-- 盲盒抽卡统一表：所有活动版本共用 blind_box_draw，按 edition 区分（1024 / year-end / 后续版本）
-- 替代旧的 code_blind_box_draw（user_id 唯一，只能服务一个版本）
-- 本地/生产用 prisma db push 同步表结构时：先备份 code_blind_box_draw，再执行本文件把老数据搬入并删除旧表

CREATE TABLE IF NOT EXISTS "blind_box_draw" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "edition" VARCHAR(32) NOT NULL,
  "option1_words" JSONB NOT NULL,
  "option2_words" JSONB,
  "drawn_at_1" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "drawn_at_2" TIMESTAMPTZ(6),
  "chosen_slot" INTEGER,
  "work_id" BIGINT,
  CONSTRAINT "blind_box_draw_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "blind_box_draw_work_id_key" UNIQUE ("work_id"),
  CONSTRAINT "blind_box_draw_user_id_edition_key" UNIQUE ("user_id", "edition"),
  CONSTRAINT "blind_box_draw_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "sys_user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "blind_box_draw_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "work_base"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'code_blind_box_draw'
  ) THEN
    INSERT INTO blind_box_draw (user_id, edition, option1_words, option2_words, drawn_at_1, drawn_at_2, chosen_slot, work_id)
    SELECT
      user_id,
      '1024',
      jsonb_build_array(theme_word_1, function_word_1, style_word_1),
      CASE
        WHEN theme_word_2 IS NOT NULL AND function_word_2 IS NOT NULL AND style_word_2 IS NOT NULL
          THEN jsonb_build_array(theme_word_2, function_word_2, style_word_2)
      END,
      drawn_at_1,
      drawn_at_2,
      chosen_slot,
      work_id
    FROM code_blind_box_draw
    ON CONFLICT (user_id, edition) DO NOTHING;

    DROP TABLE code_blind_box_draw;
  END IF;
END $$;
