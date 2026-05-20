import axios from 'axios';
import Cookies from 'js-cookie';
import { requestRefreshToken } from './UserRequest';

export class ApiClient {
    constructor(baseURL) {
        this.baseURL = baseURL || import.meta.env.VITE_API_URL || '';
        this.axiosInstance = axios.create({
            baseURL: this.baseURL,
            timeout: 10000,
            withCredentials: true,
        });

        this.isRefreshing = false;
        this.failedQueue = [];

        this.setupInterceptors();
    }

    setupInterceptors() {
        // Request interceptor
        this.axiosInstance.interceptors.request.use(
            (config) => config,
            (error) => Promise.reject(error),
        );

        // Response interceptor
        this.axiosInstance.interceptors.response.use(
            (response) => response,
            async (error) => {
                const originalRequest = error.config;
                if (error.response?.status === 401 && !originalRequest._retry) {
                    if (!this.isLoggedIn()) {
                        this.handleAuthFailure();
                        return Promise.reject(error);
                    }

                    if (this.isRefreshing) {
                        return new Promise((resolve, reject) => {
                            this.failedQueue.push({ resolve, reject });
                        })
                            .then(() => this.axiosInstance(originalRequest))
                            .catch((err) => Promise.reject(err));
                    }

                    originalRequest._retry = true;
                    this.isRefreshing = true;

                    try {
                        await this.refreshToken();
                        this.processQueue(null);
                        return this.axiosInstance(originalRequest);
                    } catch (refreshError) {
                        this.processQueue(refreshError);
                        // Xoá 'logged' cookie ngay tại đây trước khi handleAuthFailure
                        // để tránh loop: handleAuthFailure gọi logout → 401 → interceptor
                        // thấy isLoggedIn()=true → refresh lại → thất bại → loop vô tận
                        Cookies.remove('logged');
                        this.handleAuthFailure();
                        return Promise.reject(refreshError);
                    } finally {
                        this.isRefreshing = false;
                    }
                }

                return Promise.reject(error);
            },
        );
    }

    async refreshToken() {
        try {
            await requestRefreshToken();
            console.log('Token refreshed successfully');
        } catch (error) {
            console.error('Failed to refresh token:', error);
            throw error;
        }
    }

    processQueue(error) {
        this.failedQueue.forEach(({ resolve, reject }) => {
            if (error) {
                reject(error);
            } else {
                resolve();
            }
        });

        this.failedQueue = [];
    }

    handleAuthFailure() {
        // Xoá cookie 'logged' NGAY LẬP TỨC trước mọi thứ khác.
        // Nếu không xoá, interceptor sẽ thấy isLoggedIn() = true và tiếp tục
        // gọi refresh → thất bại → handleAuthFailure() → loop vô tận.
        Cookies.remove('logged');

        // Nếu đang ở trang login rồi thì không redirect nữa (tránh reload loop)
        if (window.location.pathname === '/login') return;

        // Gọi logout API để server xoá refresh token trong DB (fire-and-forget,
        // không dùng axiosInstance để tránh bị bắt lại bởi interceptor)
        fetch('/api/users/logout', { method: 'POST', credentials: 'include' }).catch(() => {});

        window.location.href = '/login';
    }

    isLoggedIn() {
        return Cookies.get('logged') === '1';
    }

    async logout() {
        try {
            await this.axiosInstance.post('/api/users/logout');
        } catch (error) {
            console.error('Logout error:', error);
        }
    }

    checkAuthStatus() {
        return this.isLoggedIn();
    }

    get(url, config) {
        return this.axiosInstance.get(url, config);
    }

    post(url, data, config) {
        return this.axiosInstance.post(url, data, config);
    }

    put(url, data, config) {
        return this.axiosInstance.put(url, data, config);
    }

    delete(url, config) {
        return this.axiosInstance.delete(url, config);
    }

    patch(url, data, config) {
        return this.axiosInstance.patch(url, data, config);
    }
}

// Export instance
export const apiClient = new ApiClient();
