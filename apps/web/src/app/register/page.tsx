import type { ReactNode } from 'react';

import { AuthForm } from '../../components/auth-form';

/**
 * Registration page: a new account gets its own empty workspace for manuals
 *
 * @returns {ReactNode}
 */
const RegisterPage = (): ReactNode => <AuthForm mode="register" />;

export default RegisterPage;
