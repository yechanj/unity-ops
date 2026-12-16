import type { Metadata, Viewport } from "next";
import "./globals.css";

const TITLE = "행사 상품 인증 페이지";
const DESCRIPTION = "행사 상품 판매 인증 및 확인";

// 카카오톡 미리보기는 og 태그를 읽음. 이미지는 app/opengraph-image.tsx
// (Vercel 에서는 metadataBase 가 운영 주소로 자동 설정되어 이미지 주소가 절대경로가 됨)
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    siteName: TITLE,
    type: "website",
    locale: "ko_KR",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fffdf6", // 휴대폰 브라우저 주소창 색 (헤더와 같은 크림색)
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
