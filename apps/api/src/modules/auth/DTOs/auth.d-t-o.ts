import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_NAME_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
  ILoginRequest,
  IRegisterRequest
} from '@manuals/shared';

/**
 * A name must have at least one visible character; any script, hyphens and apostrophes are fine
 */
const VISIBLE_CHARACTER = /\S/;

/**
 * Body of POST /api/auth/login
 */
export class LoginDTO implements ILoginRequest {
  /**
   * Email of the account
   *
   * @var {string}
   */
  @ApiProperty({ description: 'Email of the account; case does not matter', example: 'jane@example.com' })
  @IsEmail()
  @MaxLength(AUTH_EMAIL_MAX_LENGTH)
  readonly email!: string;

  /**
   * Password of the account
   *
   * @var {string}
   */
  @ApiProperty({ description: 'Password of the account', example: 'correct horse battery staple' })
  @IsString()
  @MaxLength(AUTH_PASSWORD_MAX_LENGTH)
  readonly password!: string;
}

/**
 * Body of POST /api/auth/register
 */
export class RegisterDTO implements IRegisterRequest {
  /**
   * Email of the new account
   *
   * @var {string}
   */
  @ApiProperty({ description: 'Email; stored lower-cased, one account per email', example: 'jane@example.com' })
  @IsEmail()
  @MaxLength(AUTH_EMAIL_MAX_LENGTH)
  readonly email!: string;

  /**
   * Password of the new account
   *
   * @var {string}
   */
  @ApiProperty({
    description: `${AUTH_PASSWORD_MIN_LENGTH}–${AUTH_PASSWORD_MAX_LENGTH} characters`,
    example: 'correct horse battery staple'
  })
  @IsString()
  @MinLength(AUTH_PASSWORD_MIN_LENGTH)
  @MaxLength(AUTH_PASSWORD_MAX_LENGTH)
  readonly password!: string;

  /**
   * First name
   *
   * @var {string}
   */
  @ApiProperty({ description: 'First name, shown as entered', example: 'Jane' })
  @IsString()
  @Length(1, AUTH_NAME_MAX_LENGTH)
  @Matches(VISIBLE_CHARACTER, { message: 'first_name must not be blank' })
  readonly first_name!: string;

  /**
   * Last name
   *
   * @var {string}
   */
  @ApiProperty({ description: 'Last name, shown as entered', example: 'Doe' })
  @IsString()
  @Length(1, AUTH_NAME_MAX_LENGTH)
  @Matches(VISIBLE_CHARACTER, { message: 'last_name must not be blank' })
  readonly last_name!: string;
}
