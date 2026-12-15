import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 개발 서버(npm run dev)를 휴대폰 등 같은 와이파이의 다른 기기에서 http://<PC IP>:3000 으로 열 때
  // 화면 작동 코드(JS)가 막히지 않도록 사설 IP 대역을 허용한다. (배포 환경에는 영향 없음)
  allowedDevOrigins: ["10.*.*.*", "192.168.*.*", "172.*.*.*"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
