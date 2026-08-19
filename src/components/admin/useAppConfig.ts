import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { getAppConfig, updateAppConfig } from "@/lib/app-config.functions";
import { getAuth } from "firebase/auth";

export function useAppConfig() {
  const [idToken, setIdToken] = useState<string | null>(null);
  
  useEffect(() => {
    const user = getAuth().currentUser;
    if (user) user.getIdToken().then(setIdToken);
  }, []);

  const query = useQuery({
    queryKey: ["appConfig", idToken],
    queryFn: () => idToken ? getAppConfig({ idToken }) : null,
    enabled: !!idToken,
  });

  const mutation = useMutation({
    mutationFn: (config: any) => idToken ? updateAppConfig({ idToken, config }) : Promise.reject("No token"),
    onSuccess: () => query.refetch(),
  });

  return { config: query.data, update: mutation.mutate, isLoading: query.isLoading };
}
