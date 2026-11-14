import { createMock } from '@golevelup/ts-jest';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { type Transporter, createTransport } from 'nodemailer';

import { MAIL_TIMEOUT_MS } from '../../../constants';
import { IMailMessage } from '../interfaces/mail-message.interface';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const MESSAGE: IMailMessage = { to: 'jane@example.com', subject: 'Subject', text: 'Text', html: '<p>Text</p>' };
const PRODUCTION: Record<string, unknown> = {
  SMTP_HOST: 'smtp.resend.com',
  SMTP_PORT: 587,
  SMTP_SECURE: false,
  SMTP_REQUIRE_TLS: true,
  SMTP_USER: 'resend',
  SMTP_PASSWORD: 're_secret',
  MAIL_FROM: 'Manuals <no-reply@manuals.example.com>'
};

/**
 * Spy on the promise form of sendMail; its callback overload would make the spy's type take no promise
 *
 * @param {Transporter} transporter
 *
 * @returns {jest.SpyInstance<Promise<object>, [IMailMessage]>}
 */
const spyOnSendMail = (transporter: Transporter): jest.SpyInstance<Promise<object>, [IMailMessage]> =>
  jest.spyOn(transporter, 'sendMail') as unknown as jest.SpyInstance<Promise<object>, [IMailMessage]>;

describe('MailService (unit)', () => {
  let moduleFixture: TestingModule;
  let transporter: Transporter;

  /**
   * Builds the service with the given environment
   *
   * @param {Record<string, unknown>} env
   *
   * @returns {Promise<MailService>}
   */
  const createService = async (env: Record<string, unknown>): Promise<MailService> => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => env[key]);

    moduleFixture = await Test.createTestingModule({
      providers: [MailService, { provide: ConfigService, useValue: configService }]
    }).compile();

    return moduleFixture.get<MailService>(MailService);
  };

  beforeEach(() => {
    transporter = createMock<Transporter>();
    jest.mocked(createTransport).mockReset().mockReturnValue(transporter);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', async () => {
    await expect(createService(PRODUCTION)).resolves.toBeDefined();
  });

  it('connects with the configured server, refuses a server without TLS when asked, and signs every message as MAIL_FROM', async () => {
    await createService(PRODUCTION);

    expect(createTransport).toHaveBeenCalledWith(
      {
        host: 'smtp.resend.com',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: 'resend', pass: 're_secret' },
        connectionTimeout: MAIL_TIMEOUT_MS,
        greetingTimeout: MAIL_TIMEOUT_MS,
        socketTimeout: MAIL_TIMEOUT_MS
      },
      { from: 'Manuals <no-reply@manuals.example.com>' }
    );
  });

  it('sends no credentials when SMTP_USER is not set, as Mailpit expects', async () => {
    await createService({ ...PRODUCTION, SMTP_USER: undefined, SMTP_PASSWORD: undefined, SMTP_REQUIRE_TLS: false });

    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ auth: undefined, requireTLS: false }), expect.anything());
  });

  it('send() hands the message to the transport', async () => {
    const mailService = await createService(PRODUCTION);
    const sendMailSpy = spyOnSendMail(transporter).mockResolvedValue({});

    await mailService.send(MESSAGE);

    expect(sendMailSpy).toHaveBeenCalledWith(MESSAGE);
  });

  it('send() rejects when the server refuses or cannot be reached', async () => {
    const mailService = await createService(PRODUCTION);

    spyOnSendMail(transporter).mockRejectedValue(new Error('Error upgrading connection with STARTTLS'));

    await expect(mailService.send(MESSAGE)).rejects.toThrow('Error upgrading connection with STARTTLS');
  });

  it('closes the connections on shutdown', async () => {
    const mailService = await createService(PRODUCTION);
    const closeSpy = jest.spyOn(transporter, 'close');

    mailService.onModuleDestroy();

    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
