import { apiClient } from './client';

export interface User {
    id: number;
    name: string;
    email: string;
}

export const searchUsers = async (query: string): Promise<User[]> => {
    const response = await apiClient.get('/users/search', {
        params: { q: query },
    });
    return response.data;
};
