import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "MasterAlp — Adaptive Learning Platform";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OGImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#09090b",
          color: "#fafafa",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            marginBottom: "32px",
          }}
        >
          <div
            style={{
              width: "64px",
              height: "64px",
              borderRadius: "16px",
              backgroundColor: "#fafafa",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#09090b",
              fontSize: "32px",
              fontWeight: 700,
            }}
          >
            M
          </div>
          <div style={{ fontSize: "48px", fontWeight: 700 }}>MasterAlp</div>
        </div>
        <div
          style={{
            fontSize: "24px",
            color: "#a1a1aa",
            maxWidth: "600px",
            textAlign: "center",
            lineHeight: 1.5,
          }}
        >
          Adaptive learning platform with confidence-based assessments,
          AI-powered study plans, and real-time analytics.
        </div>
        <div
          style={{
            display: "flex",
            gap: "24px",
            marginTop: "48px",
          }}
        >
          {["Assessments", "Study Plans", "Analytics", "AI-Powered"].map(
            (tag) => (
              <div
                key={tag}
                style={{
                  padding: "8px 20px",
                  borderRadius: "9999px",
                  border: "1px solid #3f3f46",
                  fontSize: "16px",
                  color: "#d4d4d8",
                }}
              >
                {tag}
              </div>
            )
          )}
        </div>
      </div>
    ),
    { ...size }
  );
}
