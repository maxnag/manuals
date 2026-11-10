import type { ReactNode } from 'react';

import { AuthForm } from '../../components/auth-form';

/**
 * Sign-in page; the only page, together with registration, that opens without a session
 *
 * @returns {ReactNode}
 */
const LoginPage = (): ReactNode => <AuthForm mode="login" />;

export default LoginPage;
