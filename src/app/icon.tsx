import { ImageResponse } from "next/og";

export const runtime = "edge";

export const size = {
  width: 32,
  height: 32,
};
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          background: "#171312",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 8,
          border: "1.5px solid #d79c74",
        }}
      >
        <svg
          width="26"
          height="26"
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="10.5"
            y="8.5"
            width="13.5"
            height="17.5"
            rx="1.8"
            fill="#d79c74"
            fillOpacity="0.28"
          />
          <rect x="8" y="6.5" width="14" height="18" rx="1.8" fill="#f3ece2" />
          <rect x="11" y="13.5" width="8" height="1.5" rx="0.7" fill="#2b2320" />
          <rect x="11" y="16.8" width="6.2" height="1.3" rx="0.6" fill="#6b5e58" />
          <rect x="11" y="19.8" width="7.4" height="1.3" rx="0.6" fill="#6b5e58" />
          <path
            d="M11.6 10.2V6.3C11.6 5.03 12.63 4 13.9 4C15.17 4 16.2 5.03 16.2 6.3V10.6C16.2 11.43 15.53 12.1 14.7 12.1C13.87 12.1 13.2 11.43 13.2 10.6V7.1"
            stroke="#f7bd3f"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
