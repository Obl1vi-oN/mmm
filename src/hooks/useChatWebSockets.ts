import { useEffect, useRef } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { upsertMessage, markMyMessagesAsRead } from '../db/messages';
import {
    API_BASE_URL,
    REVERB_HOST,
    REVERB_PORT,
    REVERB_KEY,
} from '../config/api';

import * as PusherModule from 'pusher-js/react-native';

const getPusherClass = (): any => {
    if (typeof PusherModule === 'function') return PusherModule;
    if (PusherModule && typeof (PusherModule as any).default === 'function') {
        return (PusherModule as any).default;
    }
    if (PusherModule && typeof (PusherModule as any).Pusher === 'function') {
        return (PusherModule as any).Pusher;
    }
    throw new Error('Не удалось найти класс Pusher в импортированном модуле');
};

interface UseChatWebSocketsOptions {
    chatId: number;
    userId: number;
    onNewMessage?: () => void;
    onMessagesRead?: () => void;
    onError?: (error: Error) => void;
}

export const useChatWebSockets = ({
    chatId,
    userId,
    onNewMessage,
    onMessagesRead,
    onError,
}: UseChatWebSocketsOptions) => {
    const pusherRef = useRef<any>(null);

    useEffect(() => {
        if (chatId <= 0 || !userId) return;

        let pusher: any;

        try {
            const token = useAuthStore.getState().token;
            const PusherClass = getPusherClass();

            pusher = new PusherClass(REVERB_KEY, {
                wsHost: REVERB_HOST,
                wsPort: REVERB_PORT,
                wssPort: REVERB_PORT,
                forceTLS: false,
                disableStats: true,
                enabledTransports: ['ws'],
                cluster: 'mt1',
                authEndpoint: `${API_BASE_URL}/api/broadcasting/auth`,
                auth: {
                    headers: {
                        Authorization: `Bearer ${token}`,
                        Accept: 'application/json',
                    },
                },
            });

            pusherRef.current = pusher;
            const channel = pusher.subscribe(`private-chat.${chatId}`);

            channel.bind('message-sent', async (data: any) => {
                const message = data.message;
                if (!message) return;

                await upsertMessage({
                    id: message.id,
                    chat_id: message.chat_id,
                    sender_id: message.sender_id,
                    type: message.type,
                    text: message.text,
                    media_path: message.media_path,
                    waveform: message.waveform,
                    is_read: message.is_read,
                    created_at: message.created_at,
                    updated_at: message.updated_at,
                });

                onNewMessage?.();
            });

            channel.bind('messages-read', async (data: any) => {
                if (Number(data.chatId) === chatId) {
                    await markMyMessagesAsRead(chatId, userId);
                    onMessagesRead?.();
                }
            });

            pusher.connection.bind('error', (error: any) => {
                console.error('Ошибка соединения WebSocket:', error);
                onError?.(error);
            });
        } catch (error: any) {
            console.error('Ошибка инициализации WebSockets:', error);
            onError?.(error);
        }

        return () => {
            try {
                if (pusherRef.current) {
                    pusherRef.current.unsubscribe(`private-chat.${chatId}`);
                    pusherRef.current.disconnect();
                }
            } catch (error) {
                console.error('Ошибка отключения WebSockets:', error);
            }
        };
    }, [chatId, userId]);
};
