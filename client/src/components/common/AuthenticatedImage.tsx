import React, { useEffect, useState } from "react";
import api from "../../lib/api";

interface AuthenticatedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  filename: string;
}

const AuthenticatedImage: React.FC<AuthenticatedImageProps> = ({
  filename,
  ...imageProps
}) => {
  const [objectUrl, setObjectUrl] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    let activeObjectUrl: string | undefined;
    setObjectUrl(undefined);

    api
      .get(`/files/by-name/${encodeURIComponent(filename)}`, {
        responseType: "blob",
        signal: controller.signal,
      })
      .then(({ data }) => {
        const url = URL.createObjectURL(data);
        if (controller.signal.aborted) {
          URL.revokeObjectURL(url);
          return;
        }
        activeObjectUrl = url;
        setObjectUrl(url);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error("Could not load authenticated image:", error);
        }
      });

    return () => {
      controller.abort();
      if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    };
  }, [filename]);

  return <img {...imageProps} src={objectUrl} />;
};

export default AuthenticatedImage;
