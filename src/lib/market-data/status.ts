import { isPlaceholder } from "@/lib/security";

export type MarketConnection = {
  connected: boolean;
  provider: string | null;
  message: string;
};

function configured(name: string | undefined, key: string | undefined): boolean {
  if (isPlaceholder(name) || isPlaceholder(key)) return false;
  return true;
}

export function marketConnection(): MarketConnection {
  const provider = process.env.MARKET_DATA_PROVIDER;
  const key = process.env.MARKET_DATA_API_KEY;
  if (!configured(provider, key)) {
    return {
      connected: false,
      provider: null,
      message: "시장 데이터 연결이 필요합니다. 키가 없으면 가격과 수익률을 만들지 않습니다.",
    };
  }
  return {
    connected: false,
    provider: provider ?? null,
    message: `${provider} 키는 설정되어 있지만, 이 버전의 시세 어댑터는 아직 그 공급자를 호출하지 않습니다. 직접 입력한 참고가격만 사용할 수 있습니다.`,
  };
}

export function fxConnection(): MarketConnection {
  const provider = process.env.FX_DATA_PROVIDER;
  const key = process.env.FX_DATA_API_KEY;
  if (!configured(provider, key)) {
    return { connected: false, provider: null, message: "환율 공급자 연결이 필요합니다." };
  }
  return {
    connected: false,
    provider: provider ?? null,
    message: `${provider} 환율 어댑터는 아직 연결되지 않았습니다. 환율이 없으면 원화 환산 수익률을 계산하지 않습니다.`,
  };
}

export function calendarConnection(): { connected: boolean; message: string } {
  const provider = process.env.TRADING_CALENDAR_PROVIDER;
  if (isPlaceholder(provider)) {
    return { connected: false, message: "미국 거래소 캘린더 연결이 필요합니다. 직접 입력한 거래일이 있으면 그 날짜만 사용합니다." };
  }
  return { connected: false, message: `${provider} 캘린더 어댑터는 아직 연결되지 않았습니다.` };
}
