cmake_minimum_required(VERSION 3.20)
project(djmix_audio_core LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(djmix_audio_core STATIC
  src/realtime_mixer.cpp
)
target_include_directories(djmix_audio_core PUBLIC include)
target_compile_options(djmix_audio_core PRIVATE
  $<$<CXX_COMPILER_ID:GNU,Clang>:-Wall;-Wextra;-Wpedantic;-Werror>
)

add_executable(realtime_mixer_test tests/realtime_mixer_test.cpp)
target_link_libraries(realtime_mixer_test PRIVATE djmix_audio_core)
target_compile_options(realtime_mixer_test PRIVATE
  $<$<CXX_COMPILER_ID:GNU,Clang>:-Wall;-Wextra;-Wpedantic;-Werror>
)

enable_testing()
add_test(NAME realtime_mixer_test COMMAND realtime_mixer_test)
