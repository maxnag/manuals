'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { rememberChatScroll } from '../client/chat-history';
import { documentPlacePath } from '../client/document-link';
import type { IDocumentPlace } from '../interfaces/document-viewer.interface';

/**
 * Props of a link from the chat to a place in a manual
 */
interface IDocumentPlaceLinkProps {
  /**
   * Manual to open
   *
   * @var {string}
   */
  readonly documentId: string;

  /**
   * Place to open it at: the page or the section of the fragment
   *
   * @var {IDocumentPlace}
   */
  readonly place: IDocumentPlace;

  /**
   * Classes of the link
   *
   * @var {string}
   */
  readonly className?: string;

  /**
   * Accessible name when the visible text does not say where the link goes
   *
   * @var {string}
   */
  readonly label?: string;

  /**
   * Visible text
   *
   * @var {ReactNode}
   */
  readonly children: ReactNode;
}

/**
 * Link from the chat to a place in a manual, whatever its format: the viewer knows it was opened from the chat, and the chat remembers where
 * it was scrolled to, so the way back lands on the same answer
 *
 * @param {IDocumentPlaceLinkProps} props
 *
 * @returns {ReactNode}
 */
export const DocumentPlaceLink = ({ documentId, place, className, label, children }: IDocumentPlaceLinkProps): ReactNode => (
  <Link href={documentPlacePath(documentId, place, true)} onClick={rememberChatScroll} aria-label={label} className={className}>
    {children}
  </Link>
);
