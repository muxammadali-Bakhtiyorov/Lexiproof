import crypto from 'crypto';

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}

export function verifyTelegramInitData(initDataString: string, botToken: string): { valid: boolean; user?: TelegramUser } {
  if (!initDataString || !botToken) {
    return { valid: false };
  }

  const isDevPlaceholderToken = botToken.includes('placeholder') || botToken === 'MY_BOT_TOKEN';

  try {
    const urlParams = new URLSearchParams(initDataString);
    const userParam = urlParams.get('user');

    // In local/preview mode (before BOT_TOKEN is configured), allow unsigned preview user payload
    if (isDevPlaceholderToken) {
      if (userParam) {
        return { valid: true, user: JSON.parse(userParam) as TelegramUser };
      }
      return { valid: false };
    }

    const hash = urlParams.get('hash');
    if (!hash) {
      return { valid: false };
    }

    urlParams.delete('hash');
    const paramsList: string[] = [];
    urlParams.sort();
    urlParams.forEach((val, key) => {
      paramsList.push(`${key}=${val}`);
    });
    const dataCheckString = paramsList.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    if (calculatedHash !== hash || !userParam) {
      return { valid: false };
    }

    const user = JSON.parse(userParam) as TelegramUser;
    return { valid: true, user };
  } catch (err) {
    console.error('Error verifying Telegram initData:', err);
    return { valid: false };
  }
}
