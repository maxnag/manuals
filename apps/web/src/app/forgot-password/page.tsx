import type { ReactNode } from 'react';

import { ForgotPasswordForm } from '../../components/forgot-password-form';

/**
 * Page that emails a password reset link; opens without a session
 *
 * @returns {ReactNode}
 */
const ForgotPasswordPage = (): ReactNode => <ForgotPasswordForm />;

export default ForgotPasswordPage;
