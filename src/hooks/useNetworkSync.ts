import { useEffect, useRef } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { apiClient } from '../api/client';
import { getPendingMessages, markMessageAsSent, markMessageAsFailed } from '../db/messages';
import { updateChatLastMessage } from '../db/chats';

export const useNetworkSync = () => {
    const isProcessingRef = useRef(false);

    useEffect(() => {
        const unsubscribe = NetInfo.addEventListener((state) => {
            if (state.isConnected && !isProcessingRef.current) {
                syncPendingMessages();
            }
        });

        // Попытка отправить pending сообщения при монтировании, если есть сеть
        syncPendingMessages();

        return () => {
            unsubscribe();
        };
    }, []);

    const syncPendingMessages = async () => {
        const state = await NetInfo.fetch();
        if (!state.isConnected || isProcessingRef.current) return;

        isProcessingRef.current = true;
        try {
            const pendingMessages = await getPendingMessages();

            for (const message of pendingMessages) {
                try {
                    await apiClient.post('/messages', {
                        id: message.id,
                        chat_id: message.chat_id,
                        sender_id: message.sender_id,
                        text: message.text,
                        type: message.type,
                    });

                    await markMessageAsSent(message.id);
                    await updateChatLastMessage(
                        message.chat_id,
                        message.text || '',
                        message.created_at
                    );
                } catch (error) {
                    console.error('Ошибка фоновой отправки сообщения:', error);
                    await markMessageAsFailed(message.id);
                }
            }
        } finally {
            isProcessingRef.current = false;
        }
    };
};
