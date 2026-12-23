'use client';

import Image from 'next/image';
import { blindBoxAssets, getActiveBlindBoxEdition } from '@/lib/code-blind-box';
import { cn } from '@/lib/utils';

type TraeBaoMascotVariant = 'invite' | 'selected';

type TraeBaoMascotProps = {
  className?: string;
  /** invite: 当前版本的抽卡前举牌图（1024 举 1024，年终举「码上好运」）；selected: 手持「已锁定」牌 */
  variant?: TraeBaoMascotVariant;
};

const INVITE_SIZE = { width: 165, height: 160 };

/** Figma「Asset / mascotInvite|mascotSelected / 用户定稿」165×160 */
export function TraeBaoMascot({ className, variant = 'invite' }: TraeBaoMascotProps) {
  const edition = getActiveBlindBoxEdition();
  const src = variant === 'selected' ? blindBoxAssets.mascotSelected : edition.mascotInvite;
  return (
    <div
      className={cn(
        'relative mx-auto h-[160px] w-[165px] select-none pointer-events-none',
        className
      )}
      aria-hidden
    >
      <div className="relative h-full w-full animate-trae-bao-float">
        <Image
          src={src}
          alt=""
          width={INVITE_SIZE.width}
          height={INVITE_SIZE.height}
          className="h-full w-full object-contain object-bottom"
          priority
          unoptimized
        />
      </div>
    </div>
  );
}
