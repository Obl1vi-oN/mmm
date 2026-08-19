import { apiClient } from './client';

export interface Chat {
    id: number;
    name: string | null;
    is_group: boolean;
    avatar_url: string | null;
    users: Array<{
        id: number;
        name: string;
        email: string;
        last_seen: string | null;
        is_online?: boolean;
    }>;
    messages: Array<{
        id: string;
        text: string | null;
        created_at: string;
    }>;
    unread_count: number;
    updated_at: string;
}

export const getChats = async (): Promise<Chat[]> => {
    const response = await apiClient.get('/chats');
    return response.data;
};

export const createChat = async (userId: number): Promise<Chat> => {
    const response = await apiClient.post('/chats', { user_id: userId });
    return response.data;
};

export const getChatById = async (chatId: number): Promise<Chat> => {
    const response = await apiClient.get(`/chats/${chatId}`);
    return response.data;
};

export const markChatAsRead = async (chatId: number): Promise<void> => {
    await apiClient.post(`/chats/${chatId}/read`);
};

export const getChatMessagesSync = async (chatId: number, afterTimestamp: number): Promise<any[]> => {
    const response = await apiClient.get(`/chats/${chatId}/messages/sync`, {
        params: { after_timestamp: afterTimestamp },
    });
    return response.data;
};
