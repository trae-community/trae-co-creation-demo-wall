'use client';

import Image from 'next/image';
import { cn } from '@/lib/utils';
import { blindBoxAssets } from '@/lib/code-blind-box';

const PARTICLE_STRIPS = blindBoxAssets.particles;

type BlindBoxSingleCardProps = {
  label: string;
  hint: string;
  word?: string;
  flipped: boolean;
  disabled?: boolean;
  shaking?: boolean;
  onFlip: () => void;
};

/** 单关键词卡（年终版）：复用 1024 翻牌卡的背/正面与动效，去掉字母与维度标签 */
export function BlindBoxSingleCard({
  label,
  hint,
  word,
  flipped,
  disabled,
  shaking,
  onFlip,
}: BlindBoxSingleCardProps) {
  return (
    <button
      type="button"
      disabled={disabled || (flipped && !word)}
      onClick={onFlip}
      className={cn(
        'group relative mx-auto h-[288px] w-[216px] max-w-full shrink-0 [perspective:1200px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#32f08c] rounded-xl',
        !flipped && !disabled && 'cursor-pointer',
        shaking && 'animate-blind-box-shake'
      )}
      aria-label={flipped ? word : label}
    >
      <div
        className={cn(
          'relative h-full w-full transition-transform duration-500 ease-out [transform-style:preserve-3d]',
          flipped && '[transform:rotateY(180deg)]'
        )}
      >
        <div
          className={cn(
            'absolute inset-0 overflow-hidden rounded-xl [backface-visibility:hidden]',
            !flipped && 'group-hover:-translate-y-0.5 transition-transform'
          )}
        >
          {PARTICLE_STRIPS.map((src, i) => (
            <div key={src} className="absolute left-0 right-0 h-[72px] overflow-hidden" style={{ top: i * 72 }}>
              <Image src={src} alt="" fill className="object-cover" sizes="216px" />
            </div>
          ))}
          <div className="absolute left-1/2 top-[25px] h-3 w-[46px] -translate-x-1/2">
            <Image src={blindBoxAssets.traeLogoBack} alt="" width={46} height={12} className="h-full w-full" />
          </div>
          <div className="absolute inset-x-0 top-[72px] bottom-[36px] flex flex-col items-center justify-center gap-2">
            <div className="pointer-events-none h-[72px] w-[72px] rounded-full bg-[#32f08c]/25 blur-2xl" />
            <p className="text-center text-[26px] font-bold leading-9 text-[#f6f8f5]">{label}</p>
          </div>
          <p className="absolute bottom-3 left-0 w-full text-center text-[10px] font-medium leading-[14px] text-[#f6f8f5]/90">
            {hint}
          </p>
        </div>

        <div
          className={cn(
            'absolute inset-0 overflow-hidden rounded-xl bg-white [backface-visibility:hidden] [transform:rotateY(180deg)]',
            flipped && 'animate-blind-box-reveal-pop'
          )}
        >
          <div className="absolute left-1/2 top-[21px] h-3 w-[46px] -translate-x-1/2">
            <Image src={blindBoxAssets.traeLogo} alt="TRAE" width={46} height={12} className="h-full w-full" />
          </div>
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-[120px] w-[168px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#32f08c]/20 blur-2xl" />
          <p className="absolute inset-x-0 top-1/2 -translate-y-[58%] px-3 text-center text-[30px] font-bold leading-[40px] text-[#1f221b] [overflow-wrap:anywhere]">
            {word}
          </p>
          <p className="absolute inset-x-0 bottom-[15px] text-center text-[10px] font-medium leading-[14px] text-[#66706d]">
            {label}
          </p>
        </div>
      </div>
    </button>
  );
}
