import { NextResponse } from 'next/server';

import { HealthStatusEnum, type IHealthResponse, type IPublicHealthResponse } from '@manuals/shared';

import { API_HEALTH_PATH } from '../../../constants';
import { apiURL } from '../../../server/api';
import { logger } from '../../../server/logger';

/**
 * Public health check: the API itself is not reachable from outside, only the web app is. Gives the status and the
 * version of the API with its HTTP status (200 or 503), never its checks, and needs no session, so an uptime monitor or
 * a look after a deploy can use it. Only a failure is logged: a monitor calls it every few seconds
 *
 * @returns {Promise<NextResponse<IPublicHealthResponse>>}
 */
export const GET = async (): Promise<NextResponse<IPublicHealthResponse>> => {
  const headers = { 'cache-control': 'no-store' };

  try {
    const response = await fetch(apiURL(API_HEALTH_PATH), { cache: 'no-store' });
    const { status, version } = (await response.json()) as IHealthResponse;

    return NextResponse.json({ status, version }, { status: response.status, headers });
  } catch (error) {
    logger.warn({ message: 'Health check of the API failed', reason: error instanceof Error ? error.message : String(error) });

    return NextResponse.json({ status: HealthStatusEnum.ERROR, version: null }, { status: 503, headers });
  }
};
