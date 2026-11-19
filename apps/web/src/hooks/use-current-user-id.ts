import { createContext, useContext } from 'react';

/**
 * Id of the signed-in user, given by the layout, which reads the session on the server; empty without a session
 */
export const CurrentUserIdContext = createContext('');

/**
 * Id of the signed-in user, for client components; empty without a session
 *
 * @returns {string}
 */
export const useCurrentUserId = (): string => useContext(CurrentUserIdContext);
