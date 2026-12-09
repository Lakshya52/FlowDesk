import React from 'react';
import { mediaUrl, uploadedFilename } from '../../lib/urls';
import AuthenticatedImage from './AuthenticatedImage';

interface AvatarProps {
    src?: string;
    name?: string;
    size?: number;
    style?: React.CSSProperties;
    className?: string;
    authenticated?: boolean;
}

const Avatar: React.FC<AvatarProps> = ({
    src,
    name,
    size = 32,
    style,
    className,
    authenticated = false,
}) => {
    const initials = name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?';

    const baseStyle: React.CSSProperties = {
        width: size,
        height: size,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'white',
        fontSize: size * 0.4,
        fontWeight: 600,
        overflow: 'hidden',
        flexShrink: 0,
        ...style
    };

    if (src) {
        const isPrivateUpload = authenticated && src.includes('/uploads/');
        return (
            <div
                className={className}
                style={{
                    ...baseStyle,
                    ...(isPrivateUpload
                        ? {}
                        : { background: `url(${mediaUrl(src, 'https://flowdesk-backend-l5tt.onrender.com')}) center/cover` }),
                }}
                title={name}
            >
                {isPrivateUpload && (
                    <AuthenticatedImage
                        filename={uploadedFilename(src)}
                        alt={name || "Avatar"}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                )}
            </div>
        );
    }

    return (
        <div
            className={className}
            style={{
                ...baseStyle,
                background: 'linear-gradient(135deg, var(--color-primary), #a78bfa)',
            }}
            title={name}
        >
            {initials}
        </div>
    );
};

export default Avatar;
