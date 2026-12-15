import type { QueryClient } from "@tanstack/react-query";

interface SlotStatusPayload {
    slotId: string;
    newStatus: number;

}

export const handleSlotStatusChange = async (data: SlotStatusPayload, queryClient: QueryClient) => {

    console.log('Recieved an event that a slot has been changed', data.slotId)
    await queryClient.invalidateQueries({ queryKey: ["Slots"] });
}