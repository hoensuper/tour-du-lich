import { apiClient } from './axiosClient';

const apiUser = '/api/users';

export const requestGetDashboard = async (startDate, endDate) => {
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);

    const queryString = params.toString();
    const url = `${apiUser}/admin/dashboard${queryString ? `?${queryString}` : ''}`;

    const res = await apiClient.get(url);
    return res.data;
};
