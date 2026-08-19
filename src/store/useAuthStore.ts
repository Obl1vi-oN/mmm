import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { apiClient } from '../api/client';

export interface User {
    id: number;
    name: string;
    email: string;
    last_seen?: string | null;
}

interface AuthState {
    token: string | null;
    user: User | null;
    isHydrated: boolean;
    setAuth: (token: string, user: User) => Promise<void>;
    register: (name: string, email: string, password: string) => Promise<void>;
    fetchUser: () => Promise<void>;
    logout: () => Promise<void>;
    hydrate: () => Promise<void>;
}

const TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';

export const useAuthStore = create<AuthState>((set) => ({
    token: null,
    user: null,
    isHydrated: false,

    setAuth: async (token, user) => {
        await SecureStore.setItemAsync(TOKEN_KEY, token);
        await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
        set({ token, user });
    },

    register: async (name, email, password) => {
        const response = await apiClient.post('/auth/register', {
            name,
            email,
            password,
            device_name: 'mobile',
        });

        const { token, user } = response.data;
        await SecureStore.setItemAsync(TOKEN_KEY, token);
        await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
        set({ token, user });
    },

    fetchUser: async () => {
        try {
            const response = await apiClient.get('/user');
            const user = response.data as User;
            await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
            set({ user });
        } catch (error) {
            console.error('Ошибка загрузки пользователя:', error);
            // Если не удалось загрузить пользователя, разлогиниваем
            await SecureStore.deleteItemAsync(TOKEN_KEY);
            await SecureStore.deleteItemAsync(USER_KEY);
            set({ token: null, user: null });
        }
    },

    logout: async () => {
        try {
            await apiClient.post('/logout');
        } catch (error) {
            console.error('Ошибка выхода на сервере:', error);
        }
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        await SecureStore.deleteItemAsync(USER_KEY);
        set({ token: null, user: null });
    },

    hydrate: async () => {
        const token = await SecureStore.getItemAsync(TOKEN_KEY);
        const userJson = await SecureStore.getItemAsync(USER_KEY);
        const user = userJson ? (JSON.parse(userJson) as User) : null;
        set({ token, user, isHydrated: true });
    },
}));
