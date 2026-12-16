import { ImageResponse } from "next/og";

// 카카오톡 등에 링크를 붙였을 때 나오는 미리보기 이미지 (빌드할 때 한 번 만들어짐)
// 제목은 링크 제목(og:title)으로 나오므로 그림에는 글자를 넣지 않음
export const alt = "행사 상품 인증 페이지";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const GREEN = "#2f9e44";
const CREAM = "#fffdf6";
const STRIPE = 60;
const FRUITS = ["🍉", "🍓", "🍊", "🍌", "🍇"];

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#fff6e5",
        }}
      >
        {/* 과일가게 차양: 초록·크림 줄무늬 + 물결 끝단 */}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              height: 110,
              display: "flex",
              backgroundImage: `repeating-linear-gradient(90deg, ${GREEN} 0px, ${GREEN} ${STRIPE}px, ${CREAM} ${STRIPE}px, ${CREAM} ${STRIPE * 2}px)`,
            }}
          />
          <div style={{ display: "flex", marginTop: -1 }}>
            {Array.from({ length: Math.ceil(1200 / STRIPE) }, (_, i) => (
              <div
                key={i}
                style={{
                  width: STRIPE,
                  height: STRIPE / 2,
                  borderBottomLeftRadius: STRIPE / 2,
                  borderBottomRightRadius: STRIPE / 2,
                  backgroundColor: i % 2 === 0 ? GREEN : CREAM,
                }}
              />
            ))}
          </div>
        </div>

        {/* 진열대 위 과일 */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: 20,
          }}
        >
          <div style={{ display: "flex", gap: 34, fontSize: 150, lineHeight: 1 }}>
            {FRUITS.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
          {/* 나무 진열대 */}
          <div
            style={{
              display: "flex",
              marginTop: 18,
              width: 1000,
              height: 34,
              borderRadius: 17,
              backgroundColor: "#e9a65a",
              boxShadow: "0 12px 0 #c57d35",
            }}
          />
        </div>
      </div>
    ),
    size,
  );
}
