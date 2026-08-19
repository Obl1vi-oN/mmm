import axios from 'axios';
import { useAuthStore } from '../store/useAuthStore';
import { API_URL } from '../config/api';

export const apiClient = axios.create({
    baseURL: API_URL,
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    },
});

// Интерцептор для автоматического добавления токена ко всем запросам
apiClient.interceptors.request.use((config) => {
    const token = useAuthStore.getState().token;

    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
});