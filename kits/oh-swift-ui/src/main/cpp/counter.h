#pragma once
#include <napi/native_api.h>

napi_value MountCounter(napi_env env, napi_callback_info info);
napi_value UpdateCounter(napi_env env, napi_callback_info info);
napi_value UnmountCounter(napi_env env, napi_callback_info info);
