import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { ResetPasswordForm } from '../../components/reset-password-form';

/**
 * The page never sends a Referer: a link on it must not carry the address of the reset page anywhere
 */
export const metadata: Metadata = { referrer: 'no-referrer' };

/**
 * Page of the emailed reset link; opens with a session and without one
 *
 * @returns {ReactNode}
 */
const ResetPasswordPage = (): ReactNode => <ResetPasswordForm />;

export default ResetPasswordPage;
