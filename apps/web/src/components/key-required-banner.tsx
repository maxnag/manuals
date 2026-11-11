'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { SETTINGS_PATH } from '../constants';

/**
 * Props of the banner
 */
interface IKeyRequiredBannerProps {
  /**
   * What the missing key blocks on this page, e.g. "upload manuals"
   *
   * @var {string}
   */
  readonly action: string;
}

/**
 * Tells why uploads and questions are locked when the workspace has no API key and the server lends none of its own,
 * and where to fix it
 *
 * @param {IKeyRequiredBannerProps} props
 *
 * @returns {ReactNode}
 */
export const KeyRequiredBanner = ({ action }: IKeyRequiredBannerProps): ReactNode => (
  <div
    role="alert"
    className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
    Add your API key to {action}: you pay the provider directly, at its own prices.{' '}
    <Link href={SETTINGS_PATH} className="font-medium underline">
      Open settings
    </Link>
  </div>
);
