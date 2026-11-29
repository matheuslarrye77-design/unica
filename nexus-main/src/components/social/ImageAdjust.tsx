import { ImageCrop } from '@/components/journal/ImageCrop';
import type { FC } from 'react';

export const ImageAdjust: FC<{ file: File; onCancel: () => void; onConfirm: (file: File) => void; aspect?: number; holdCrop?: boolean }> = ({ file, onCancel, onConfirm, holdCrop = false }) => (
  <ImageCrop file={file} holdCrop={holdCrop} onCancel={onCancel} onConfirm={onConfirm} />
);
