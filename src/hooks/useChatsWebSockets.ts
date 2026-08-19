import { useEffect, useRef } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { upsertMessage } from '../db/messages';
import { updateChatLastMessage } from '../db/chats';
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

interface UseChatsWebSocketsOptions {
    chatIds: number[];
    currentUserId?: number;
    onUpdate?: () => void;
}

export const useChatsWebSockets = ({ chatIds, currentUserId, onUpdate }: UseChatsWebSocketsOptions) => {
    const pusherRef = useRef<any>(null);

    useEffect(() => {
        if (chatIds.length === 0 || !currentUserId) return;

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

            for (const chatId of chatIds) {
                const channel = pusher.subscribe(`private-chat.${chatId}`);

                channel.bind('message-sent', async (data: any) => {
                    const message = data.message;
                    if (!message || message.sender_id === currentUserId) return;

                    await upsertMessage({
                        id: message.id,
                        chat_id: message.chat_id,
                        sender_id: message.sender_id,
                        type: message.type,
                        text: message.text,
                        media_path: message.media_path,
                        waveform: message.waveform,
                        is_read: false, // Входящее сообщение изначально непрочитанное
                        created_at: message.created_at,
                        updated_at: message.updated_at,
                    });

                    await updateChatLastMessage(
                        message.chat_id,
                        message.text || '',
                        message.created_at,
                        true // увеличиваем unread_count
                    );

                    onUpdate?.();
                });
            }
        } catch (error: any) {
            console.error('Ошибка инициализации WebSockets для списка чатов:', error);
        }

        return () => {
            try {
                if (pusherRef.current) {
                    for (const chatId of chatIds) {
                        pusherRef.current.unsubscribe(`private-chat.${chatId}`);
                    }
                    pusherRef.current.disconnect();
                }
            } catch (error) {
                console.error('Ошибка отключения WebSockets для списка чатов:', error);
            }
        };
    }, [chatIds.join(','), currentUserId]);
};
